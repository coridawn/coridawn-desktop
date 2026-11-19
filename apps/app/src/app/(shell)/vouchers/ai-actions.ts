"use server";

import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  AiProviderRouter,
  parseVoucherPrompt,
  type ParsedVoucherResult,
} from "@indisoftpro/ai";
import {
  buildIndiDraftFixPlan,
  validateVoucherCandidate,
  type DraftFixProposalItem,
  type VoucherValidationInput,
} from "@indisoftpro/validation";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { readGate, writeGate } from "@/lib/tenant-gate";
import type {
  AiAnomalyItem,
  AiGhostSuggestion,
} from "@/modules/transactions/components/entry-flow/types";
import type { ServerActionResult } from "./actions";

const pgSql = createSql();

// Per-company rate limiter (25 requests / 60s window)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 25;
const RATE_LIMIT_WINDOW_MS = 60_000;

function checkCompanyRateLimit(companyId: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(companyId);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(companyId, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return false;
  }
  bucket.count += 1;
  return true;
}

const aiLineOutputSchema = z.array(
  z.object({
    description: z.string().min(1),
    quantity: z.union([z.string(), z.number()]),
    unit: z.string().optional().default("Nos"),
    rate: z.union([z.string(), z.number()]),
    discount: z.union([z.string(), z.number()]).optional().default("0.00"),
    hsnSac: z.string().optional().default(""),
    gstPercent: z.union([z.string(), z.number()]).optional().default(18),
  }),
);

export interface ParsedAiVoucherLine {
  description: string;
  quantity: string;
  unit: string;
  rate: string;
  discount: string;
  hsnSac: string;
  stockItemId: string | null;
  taxRateId: string | null;
}

const describeInputSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(3, "Enter a description of the items.")
    .max(1500),
  stockItems: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      baseUnit: z.string().nullable(),
      hsnSac: z.string().nullable(),
    }),
  ),
  taxRates: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      rate: z.string(),
    }),
  ),
});

/**
 * Deterministic fallback parser when AI is unavailable or times out.
 * Parses patterns like "10 Industrial Valves @ 1450 18% GST, 5 Copper Pipes @ 620".
 */
function deterministicParseLines(
  prompt: string,
  stockItems: z.infer<typeof describeInputSchema>["stockItems"],
  taxRates: z.infer<typeof describeInputSchema>["taxRates"],
): ParsedAiVoucherLine[] {
  const segments = prompt
    .split(/\n|;|,(?=\s*\d|\s*[A-Za-z])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const results: ParsedAiVoucherLine[] = [];

  for (const seg of segments) {
    const qtyMatch = seg.match(
      /^(\d+(?:\.\d+)?)\s*(?:x|nos|pcs|kg|mtr|units)?\s+(.+)/i,
    );
    const qtyStr = qtyMatch?.[1] ?? "1";
    const rest = qtyMatch?.[2] ?? seg;

    const rateMatch = rest.match(/(?:@|at|rs\.?|₹)\s*(\d+(?:\.\d+)?)/i);
    const rateStr = rateMatch?.[1] ?? "0.00";

    const gstMatch = rest.match(/(\d+(?:\.\d+)?)\s*%\s*(?:gst|igst|tax)?/i);
    const gstNum = gstMatch ? Number(gstMatch[1]) : 18;

    const cleanDesc = rest
      .replace(/(?:@|at|rs\.?|₹)\s*\d+(?:\.\d+)?/gi, "")
      .replace(/\bwith\b/gi, "")
      .replace(/\d+(?:\.\d+)?\s*%\s*(?:gst|igst|tax)?/gi, "")
      .trim();

    const description = cleanDesc || seg;
    const matchedStock = stockItems.find(
      (s) =>
        s.name.toLowerCase().includes(description.toLowerCase()) ||
        description.toLowerCase().includes(s.name.toLowerCase()),
    );
    const matchedTax =
      taxRates.find((r) => Number(r.rate) === gstNum) ??
      taxRates.find((r) => Number(r.rate) === 18) ??
      taxRates[0];

    let qtyDec: Decimal;
    let rateDec: Decimal;
    try {
      qtyDec = new Decimal(qtyStr);
      if (qtyDec.lte(0)) qtyDec = new Decimal(1);
    } catch {
      qtyDec = new Decimal(1);
    }
    try {
      rateDec = new Decimal(rateStr);
      if (rateDec.isNegative()) rateDec = new Decimal(0);
    } catch {
      rateDec = new Decimal(0);
    }

    results.push({
      description: matchedStock ? matchedStock.name : description,
      quantity: qtyDec.toString(),
      unit: matchedStock?.baseUnit ?? "Nos",
      rate: rateDec.toFixed(2),
      discount: "0.00",
      hsnSac: matchedStock?.hsnSac ?? "",
      stockItemId: matchedStock?.id ?? null,
      taxRateId: matchedTax?.id ?? null,
    });
  }

  return results;
}

export async function describeToVoucherLinesAction(
  rawInput: z.infer<typeof describeInputSchema>,
): Promise<
  ServerActionResult<{
    lines: ParsedAiVoucherLine[];
    source: "ai" | "deterministic";
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  const parsed = describeInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid description.",
      code: "INVALID_INPUT",
    };
  }

  const { prompt, stockItems, taxRates } = parsed.data;
  if (!checkCompanyRateLimit(gate.scope.companyId)) {
    return {
      ok: false,
      error:
        "AI rate limit reached (max 25 requests/minute). Please wait a moment.",
      code: "RATE_LIMITED",
    };
  }

  try {
    const router = new AiProviderRouter({ env: process.env });
    const aiPrompt = `You are an Indian GST invoice line-item parser.
Convert the user's natural-language description into a JSON array of invoice line items.
User description: "${prompt}"

Return ONLY a JSON array of objects with keys:
- "description": string
- "quantity": number
- "unit": string (e.g. "Nos", "Kg", "Mtr", "Hrs")
- "rate": number (unit price in INR)
- "discount": number (discount in INR, default 0)
- "hsnSac": string (4 to 8 digit HSN/SAC code if known, else "")
- "gstPercent": number (0, 5, 12, 18, or 28)`;

    const response = await Promise.race([
      router.complete([{ role: "user", content: aiPrompt }], undefined, {
        temperature: 0.1,
        maxTokens: 700,
      }),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error("AI timeout after 8s")), 8000),
      ),
    ]);

    if (response && response.text) {
      const jsonMatch = response.text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const rawJson = JSON.parse(jsonMatch[0]) as unknown;
        const validated = aiLineOutputSchema.safeParse(rawJson);
        if (validated.success && validated.data.length > 0) {
          const lines: ParsedAiVoucherLine[] = validated.data.map((item) => {
            const matchedStock = stockItems.find(
              (s) =>
                s.name.toLowerCase() === item.description.toLowerCase() ||
                s.name.toLowerCase().includes(item.description.toLowerCase()),
            );
            const gstNum = Number(item.gstPercent);
            const matchedTax =
              taxRates.find((r) => Number(r.rate) === gstNum) ??
              taxRates.find((r) => Number(r.rate) === 18) ??
              taxRates[0];

            const qtyDec = new Decimal(String(item.quantity || "1"));
            const rateDec = new Decimal(String(item.rate || "0"));
            const discDec = new Decimal(String(item.discount || "0"));

            return {
              description: matchedStock ? matchedStock.name : item.description,
              quantity: qtyDec.greaterThan(0) ? qtyDec.toString() : "1",
              unit: matchedStock?.baseUnit ?? item.unit ?? "Nos",
              rate: rateDec.isNegative() ? "0.00" : rateDec.toFixed(2),
              discount: discDec.isNegative() ? "0.00" : discDec.toFixed(2),
              hsnSac: matchedStock?.hsnSac ?? item.hsnSac ?? "",
              stockItemId: matchedStock?.id ?? null,
              taxRateId: matchedTax?.id ?? null,
            };
          });
          return { ok: true, data: { lines, source: "ai" } };
        }
      }
    }
  } catch {
    // Fall back cleanly to deterministic parser
  }

  const fallback = deterministicParseLines(prompt, stockItems, taxRates);
  return {
    ok: true,
    data: { lines: fallback, source: "deterministic" },
  };
}

export async function parseVoucherWithAiAction(input: {
  prompt: string;
  parties?: Array<{
    id: string;
    name: string;
    gstin?: string | null;
    partyType?: string | null;
  }>;
  stockItems?: Array<{
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
    standardRate?: string | null;
  }>;
  taxRates?: Array<{ id: string; rate: string }>;
}): Promise<ServerActionResult<ParsedVoucherResult>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  try {
    const parsed = parseVoucherPrompt(input.prompt, {
      knownParties: input.parties,
      knownItems: input.stockItems,
    });
    return { ok: true, data: parsed };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not parse voucher description.",
      code: "PARSE_ERROR",
    };
  }
}

export async function suggestNextLineGhostAction(input: {
  partyAccountId: string;
  existingDescriptions: string[];
  stockItems: Array<{
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
    standardSellingPrice?: string | null;
    gstRate?: string | null;
  }>;
  taxRates: Array<{ id: string; rate: string }>;
}): Promise<ServerActionResult<AiGhostSuggestion | null>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  if (!input.partyAccountId) return { ok: true, data: null };

  const existingLower = new Set(
    input.existingDescriptions.map((d) => d.trim().toLowerCase()),
  );
  const candidateStock = input.stockItems.find(
    (s) => !existingLower.has(s.name.toLowerCase()),
  );
  if (!candidateStock) {
    return { ok: true, data: null };
  }

  const targetRate = Number(candidateStock.gstRate ?? 18);
  const defaultTax =
    input.taxRates.find((r) => Number(r.rate) === targetRate) ??
    input.taxRates[0];

  return {
    ok: true,
    data: {
      description: candidateStock.name,
      stockItemId: candidateStock.id,
      hsnSac: candidateStock.hsnSac ?? "",
      quantity: "1",
      unit: candidateStock.baseUnit ?? "Nos",
      rate: candidateStock.standardSellingPrice ?? "0.00",
      taxRate: defaultTax?.id ?? "",
      reason: "Frequently billed item for this party",
    },
  };
}

export async function checkVoucherAnomaliesAction(input: {
  flowId: string;
  supplyCategory: string;
  partyGstin: string | null;
  grandTotal: string;
  hasUnverifiedRates: boolean;
  lines: Array<{
    description: string;
    quantity: string;
    rate: string;
    discount: string;
    hsnSac: string;
  }>;
}): Promise<ServerActionResult<AiAnomalyItem[]>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  const warnings: AiAnomalyItem[] = [];

  if (input.supplyCategory === "B2B" && !input.partyGstin) {
    warnings.push({
      id: "anom-b2b-no-gstin",
      severity: "warning",
      message:
        "Supply category is set to B2B Regular, but the selected party does not have a GSTIN on record.",
      field: "party",
      source: "rule",
    });
  }

  try {
    const totalDec = new Decimal(input.grandTotal || "0");
    if (
      (input.flowId === "sale" || input.flowId === "purchase") &&
      totalDec.gte(new Decimal("50000"))
    ) {
      warnings.push({
        id: "anom-eway-threshold",
        severity: "info",
        message:
          "Invoice value is ₹50,000 or more. An e-Way Bill may be required for movement of goods (check with your accountant).",
        field: "tax-totals",
        source: "rule",
      });
    }
  } catch {
    // ignore invalid decimal
  }

  if (input.hasUnverifiedRates) {
    warnings.push({
      id: "anom-unverified-rate",
      severity: "warning",
      message:
        "One or more line items use an unverified tax rate placeholder. Verify HSN/SAC rate before GSTR-1 filing.",
      field: "items",
      source: "rule",
    });
  }

  input.lines.forEach((line, idx) => {
    try {
      const qty = new Decimal(line.quantity || "0");
      const rate = new Decimal(line.rate || "0");
      const disc = new Decimal(line.discount || "0");
      const gross = qty.times(rate);
      if (gross.gt(0) && disc.dividedBy(gross).gt(new Decimal("0.40"))) {
        warnings.push({
          id: `anom-high-disc-${idx}`,
          severity: "warning",
          message: `Row #${idx + 1} (${line.description || "Untitled"}) has a discount exceeding 40% of gross line value.`,
          field: "items",
          source: "rule",
        });
      }
    } catch {
      // ignore
    }
  });

  return { ok: true, data: warnings };
}

const feedbackSchema = z.object({
  flowId: z.string().min(1),
  suggestionKind: z.enum(["describe_lines", "ghost_line", "anomaly_check"]),
  sentiment: z.enum(["up", "down"]),
  context: z.record(z.string(), z.unknown()).optional().default({}),
});

export async function recordAiSuggestionFeedbackAction(
  rawInput: z.infer<typeof feedbackSchema>,
): Promise<ServerActionResult<{ recorded: boolean }>> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const parsed = feedbackSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid feedback payload.",
      code: "INVALID_FEEDBACK",
    };
  }
  const input = parsed.data;
  try {
    await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        await tx.execute(sql`
          INSERT INTO ai_suggestion_feedback (
            company_id,
            user_id,
            flow_id,
            suggestion_kind,
            sentiment,
            context
          )
          VALUES (
            ${gate.scope.companyId}::uuid,
            ${gate.scope.userId},
            ${input.flowId},
            ${input.suggestionKind},
            ${input.sentiment},
            ${JSON.stringify(input.context)}::jsonb
          )
        `);
      },
    );
    return { ok: true, data: { recorded: true } };
  } catch {
    return { ok: true, data: { recorded: false } };
  }
}

export interface FixWithIndiResult {
  mode: "draft";
  requiresConfirmation: true;
  fixes: DraftFixProposalItem[];
  unfixableCount: number;
  summaryText: string;
}

/**
 * Generates draft-only fixes for pre-post voucher validation issues.
 * Never posts or mutates books; returns proposed field patches for explicit confirmation.
 */
export async function fixWithIndiAction(
  input: VoucherValidationInput,
): Promise<ServerActionResult<FixWithIndiResult>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  const validation = validateVoucherCandidate(input);
  const plan = buildIndiDraftFixPlan(validation.issues);
  const summaryText =
    plan.fixes.length > 0
      ? `Indi prepared ${plan.fixes.length} draft fix${plan.fixes.length > 1 ? "es" : ""} for your confirmation.`
      : "No automatic draft fixes are available; review highlighted fields manually.";

  return {
    ok: true,
    data: {
      mode: "draft",
      requiresConfirmation: true,
      fixes: plan.fixes,
      unfixableCount: plan.unfixableCount,
      summaryText,
    },
  };
}
