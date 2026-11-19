import { z } from "zod";
import { NAV_BY_ID } from "../../config/nav-manifest";

export const aiRouteResponseSchema = z.object({
  intent: z.enum(["navigate", "action", "answer", "none"]),
  targetIds: z.array(z.string()).max(5).default([]),
  answer: z.string().max(400).optional(),
});

export type AiRouteResponse = z.infer<typeof aiRouteResponseSchema>;

/**
 * Strictly validates model JSON output and strips any targetId not present in
 * the canonical NAV_MANIFEST. Never allows invented routes or arbitrary URLs.
 */
export function validateAiSearchResponse(
  rawText: string,
  allowedIds: ReadonlySet<string> = new Set(NAV_BY_ID.keys()),
): AiRouteResponse {
  try {
    const cleaned = rawText
      .trim()
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      return { intent: "none", targetIds: [] };
    }
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    const validated = aiRouteResponseSchema.safeParse(parsed);
    if (!validated.success) {
      return { intent: "none", targetIds: [] };
    }
    const safeIds = validated.data.targetIds
      .filter((id) => allowedIds.has(id))
      .slice(0, 5);
    return {
      intent:
        (validated.data.intent === "navigate" ||
          validated.data.intent === "action") &&
        safeIds.length === 0
          ? "none"
          : validated.data.intent,
      targetIds: safeIds,
      answer: validated.data.answer,
    };
  } catch {
    return { intent: "none", targetIds: [] };
  }
}
